import './polyfills';
import 'Styles/globals.css';
import './index.css';

const initializeUrl = `${
  window.Prowlarr.urlBase
}/initialize.json?t=${Date.now()}`;
const response = await fetch(initializeUrl);

window.Prowlarr = await response.json();

// Start the data requests the first route needs now, so they run in
// parallel with downloading and evaluating the app bundle instead of after
// it. The ajax layer consumes these one-shot promises when the app boots.
const prefetchUrls = [
  '/customFilter',
  '/tag',
  '/appprofile',
  '/indexer',
  '/indexerStatus',
  '/indexer/categories',
  '/config/ui',
  '/config/host',
  '/system/status',
  '/localization',
];

window.Prowlarr.prefetch = prefetchUrls.reduce(
  (acc: Record<string, Promise<unknown>>, url) => {
    const request = fetch(`${window.Prowlarr.apiRoot}${url}`, {
      credentials: 'same-origin',
      headers: {
        'X-Api-Key': window.Prowlarr.apiKey,
        'X-Prowlarr-Client': 'true',
      },
    }).then((res) => {
      if (!res.ok) {
        return Promise.reject(new Error(`${res.status}`));
      }

      return res.json();
    });

    // Failures fall back to a normal request when consumed; avoid an
    // unhandled rejection in the meantime.
    request.catch(() => undefined);

    acc[url] = request;

    return acc;
  },
  {}
);

/* eslint-disable no-undef, @typescript-eslint/ban-ts-comment */
// @ts-ignore 2304
__webpack_public_path__ = `${window.Prowlarr.urlBase}/`;
/* eslint-enable no-undef, @typescript-eslint/ban-ts-comment */

const { bootstrap } = await import('./bootstrap');

await bootstrap();
