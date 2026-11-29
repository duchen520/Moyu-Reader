import { importTxt } from './importTxt';

self.onmessage = async (event: MessageEvent<File>) => {
  try {
    self.postMessage({ book: await importTxt(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
