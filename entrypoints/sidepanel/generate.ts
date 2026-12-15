import {
  GENERATE_PORT,
  isWorkerToPanel,
  type GenerateRequest,
  type PanelToWorker,
  type WorkerToPanel,
} from '@/lib/messages';

/** Under the worker's 30 s idle limit, so it survives slow models. */
const PING_MS = 20_000;

export type GenerateHandle = { result: Promise<WorkerToPanel>; cancel: () => void };

/** Ask the background worker for CSS. Cancelling closes the port, which aborts the request. */
export function startGenerate(request: Omit<GenerateRequest, 'type'>): GenerateHandle {
  const port = browser.runtime.connect({ name: GENERATE_PORT });
  let timer: ReturnType<typeof setInterval> | undefined;
  let settle: (value: WorkerToPanel) => void = () => {};
  const result = new Promise<WorkerToPanel>((resolve) => {
    settle = (value) => {
      clearInterval(timer);
      resolve(value);
    };
  });

  port.onMessage.addListener((message: unknown) => {
    if (!isWorkerToPanel(message)) return;
    settle(message);
    port.disconnect();
  });
  port.onDisconnect.addListener(() => {
    void browser.runtime.lastError;
    settle({ type: 'error', kind: 'network', message: 'The request was interrupted. Try again.' });
  });

  const post = (message: PanelToWorker) => {
    try {
      port.postMessage(message);
    } catch {
      settle({ type: 'error', kind: 'network', message: 'The request was interrupted. Try again.' });
    }
  };
  post({ type: 'generate', ...request });
  timer = setInterval(() => post({ type: 'ping' }), PING_MS);

  return {
    result,
    cancel: () => {
      settle({ type: 'error', kind: 'network', message: 'Cancelled.' });
      port.disconnect();
    },
  };
}
