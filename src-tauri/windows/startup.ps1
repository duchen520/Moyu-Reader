$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$app = $env:MOYU_STARTUP_EXE
$operation = $env:MOYU_STARTUP_OPERATION
$directory = Join-Path ([Environment]::GetFolderPath('ProgramFiles')) ([string][char]0x58A8 + [char]0x5C7F)
$expected = Join-Path $directory 'tomato-reader.exe'
if ($app -ine $expected) {
    if ($operation -eq 'status') { 'unavailable'; exit 0 }
    throw 'Startup requires the standard Program Files installation.'
}
foreach ($path in @($directory, $app)) {
    if ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Startup is unavailable for a redirected installation.'
    }
}

Import-Module ScheduledTasks
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$sid = $identity.User.Value
$name = "MoyuReader-Logon-$sid"
$tasks = @(Get-ScheduledTask -TaskPath '\')
function Test-OwnedTask($task) {
    $task.TaskName -match '^MoyuReader-Logon-S-1-[0-9-]+$' -and
        @($task.Actions).Count -eq 1 -and
        $task.Actions[0].Execute -ieq $expected -and
        [string]::IsNullOrEmpty($task.Actions[0].Arguments)
}
if ($operation -eq 'remove-installation') {
    foreach ($task in $tasks) {
        if (Test-OwnedTask $task) {
            Unregister-ScheduledTask -TaskPath '\' -TaskName $task.TaskName -Confirm:$false
        }
    }
    exit 0
}
$existing = $tasks | Where-Object TaskName -EQ $name | Select-Object -First 1
if ($existing -and !(Test-OwnedTask $existing)) {
    throw 'A different task already owns this name.'
}
switch ($operation) {
    'status' {
        if ($existing -and $existing.Settings.Enabled) { 'enabled' } else { 'disabled' }
    }
    'enable' {
        $registration = @{
            TaskPath = '\'
            TaskName = $name
            Action = New-ScheduledTaskAction -Execute $expected -WorkingDirectory $directory
            Trigger = New-ScheduledTaskTrigger -AtLogOn -User $identity.Name
            Principal = New-ScheduledTaskPrincipal -UserId $sid -LogonType Interactive -RunLevel Highest
            Settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
            Force = $true
        }
        Register-ScheduledTask @registration | Out-Null
        'enabled'
    }
    'disable' {
        if ($existing) { Unregister-ScheduledTask -TaskPath '\' -TaskName $name -Confirm:$false }
        'disabled'
    }
    default { throw 'Invalid startup operation.' }
}
