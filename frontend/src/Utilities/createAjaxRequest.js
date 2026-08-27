import $ from 'jquery';

const absUrlRegex = /^(https?:)?\/\//i;
const apiRoot = window.Prowlarr.apiRoot;

function isRelative(ajaxOptions) {
  return !absUrlRegex.test(ajaxOptions.url);
}

function addRootUrl(ajaxOptions) {
  ajaxOptions.url = apiRoot + ajaxOptions.url;
}

function addApiKey(ajaxOptions) {
  ajaxOptions.headers = ajaxOptions.headers || {};
  ajaxOptions.headers['X-Api-Key'] = window.Prowlarr.apiKey;
}

function addUIHeader(ajaxOptions) {
  ajaxOptions.headers = ajaxOptions.headers || {};
  ajaxOptions.headers['X-Prowlarr-Client'] = true;
}

function addContentType(ajaxOptions) {
  if (
    ajaxOptions.contentType == null &&
    ajaxOptions.dataType === 'json' &&
    (ajaxOptions.method === 'PUT' || ajaxOptions.method === 'POST' || ajaxOptions.method === 'DELETE')) {
    ajaxOptions.contentType = 'application/json';
  }
}

function createRealAjaxRequest(originalAjaxOptions) {
  const requestXHR = new window.XMLHttpRequest();
  let aborted = false;
  let complete = false;

  function abortRequest() {
    if (!complete) {
      aborted = true;
      requestXHR.abort();
    }
  }

  const ajaxOptions = { dataType: 'json', ...originalAjaxOptions };

  if (isRelative(ajaxOptions)) {
    addRootUrl(ajaxOptions);
    addApiKey(ajaxOptions);
    addUIHeader(ajaxOptions);
    addContentType(ajaxOptions);
  }

  const request = $.ajax({
    xhr: () => requestXHR,
    ...ajaxOptions
  }).then(null, (xhr, textStatus, errorThrown) => {
    xhr.aborted = aborted;

    return $.Deferred().reject(xhr, textStatus, errorThrown).promise();
  }).always(() => {
    complete = true;
  });

  return {
    request,
    abortRequest
  };
}

function takePrefetched(ajaxOptions) {
  const prefetch = window.Prowlarr.prefetch;

  if (!prefetch) {
    return null;
  }

  const method = (ajaxOptions.method || ajaxOptions.type || 'GET').toUpperCase();
  const hasData = ajaxOptions.data && Object.keys(ajaxOptions.data).length > 0;

  if (method !== 'GET' || hasData || !isRelative(ajaxOptions)) {
    return null;
  }

  const prefetched = prefetch[ajaxOptions.url];

  if (prefetched) {
    delete prefetch[ajaxOptions.url];
  }

  return prefetched || null;
}

export default function createAjaxRequest(originalAjaxOptions) {
  // Data the boot script started fetching in parallel with the app bundle;
  // hand it over instead of issuing a second request. On failure, fall back
  // to a normal request.
  const prefetched = takePrefetched({ ...originalAjaxOptions });

  if (prefetched) {
    let fallback = null;
    const deferred = $.Deferred();

    prefetched.then(
      (data) => deferred.resolve(data, 'success'),
      () => {
        fallback = createRealAjaxRequest(originalAjaxOptions);
        fallback.request.then(
          (data, textStatus, xhr) => deferred.resolve(data, textStatus, xhr),
          (xhr, textStatus, errorThrown) => deferred.reject(xhr, textStatus, errorThrown)
        );
      }
    );

    return {
      request: deferred.promise(),
      abortRequest: () => {
        if (fallback) {
          fallback.abortRequest();
        }
      }
    };
  }

  return createRealAjaxRequest(originalAjaxOptions);
}
