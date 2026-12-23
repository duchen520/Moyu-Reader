//! Isolated requests for user-selected sources. Never reuse the official session.
use std::{net::Ipv4Addr, time::Duration};
use url::{Host, Url};

fn public(ip: Ipv4Addr) -> bool {
    !matches!(ip.octets(),
        [0 | 10 | 127, ..] | [100, 64..=127, ..] | [169, 254, ..] |
        [172, 16..=31, ..] | [192, 0, 0 | 2, _] | [192, 88, 99, _] |
        [192, 168, ..] | [198, 18 | 19, ..] | [198, 51, 100, _] |
        [203, 0, 113, _] | [224..=255, ..])
}

fn validate(raw: &str) -> Result<Url, String> {
    let url = Url::parse(raw).map_err(|_| "无效网址")?;
    if raw.len() > 8192 || url.scheme() != "https" || url.port().is_some()
        || !url.username().is_empty() || url.password().is_some()
        || !matches!(url.host(), Some(Host::Domain(name)) if name.contains('.') && !name.ends_with('.'))
    {
        return Err("仅支持 HTTPS 公网域名和默认端口".into());
    }
    Ok(url)
}

pub async fn fetch(raw: &str) -> Result<String, String> {
    tokio::time::timeout(Duration::from_secs(20), read(validate(raw)?))
        .await.map_err(|_| "书源请求超时")?
}

async fn read(url: Url) -> Result<String, String> {
    let host = url.host_str().ok_or("缺少域名")?;
    let addr = tokio::net::lookup_host((host, 443)).await.map_err(|_| "域名解析失败")?
        .find(|a| matches!(a.ip(), std::net::IpAddr::V4(ip) if public(ip)))
        .ok_or("仅允许访问公网 IPv4 地址")?;
    let client = reqwest::Client::builder().no_proxy().https_only(true)
        .resolve(host, addr).redirect(reqwest::redirect::Policy::none())
        .user_agent("MoYu Reader").build().map_err(|_| "无法初始化书源连接")?;
    let mut current = url.clone();
    for _ in 0..4 {
        let mut res = client.get(current.clone()).send().await.map_err(|_| "书源连接失败")?;
        if res.status().is_redirection() {
            current = res.headers().get("location").and_then(|v| v.to_str().ok())
                .and_then(|v| current.join(v).ok())
                .filter(|v| v.origin() == url.origin() && validate(v.as_str()).is_ok())
                .ok_or("已阻止跨站跳转")?;
            continue;
        }
        if !res.status().is_success() { return Err(format!("书源返回 {}", res.status())); }
        let mut bytes = Vec::new();
        while let Some(chunk) = res.chunk().await.map_err(|_| "书源响应中断")? {
            if bytes.len() + chunk.len() > 4 * 1024 * 1024 { return Err("单页超过 4 MB".into()); }
            bytes.extend_from_slice(&chunk);
        }
        return String::from_utf8(bytes).map_err(|_| "仅支持 UTF-8 编码".into());
    }
    Err("跳转次数过多".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn public_only() {
        for addr in ["127.0.0.1","169.254.169.254","10.0.0.1","192.168.1.1","172.16.1.2","100.64.0.1","224.0.0.1","0.0.0.0"] {
            assert!(!public(addr.parse().unwrap()));
        }
        assert!(public(Ipv4Addr::new(8,8,8,8)));
    }
    #[test]
    fn https_domains_only() {
        for raw in ["http://example.com","file:///secret","https://[::1]","https://127.1","https://localhost","https://user@example.com","https://example.com:8000"] {
            assert!(validate(raw).is_err());
        }
        assert!(validate("https://example.org/book").is_ok());
    }
}
