declare module '*.module.css';

interface Window {
  Prowlarr: {
    apiKey: string;
    apiRoot: string;
    instanceName: string;
    prefetch?: Record<string, Promise<unknown>>;
    theme: string;
    urlBase: string;
    version: string;
  };
}
