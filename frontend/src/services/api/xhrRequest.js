export function xhrRequestWithProgress(url, options = {}) {
  const {
    method = 'GET',
    headers = {},
    body = null,
    credentials = 'same-origin',
    signal,
    onUploadProgress,
    onUploadComplete,
  } = options;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;

    const cleanup = () => {
      signal?.removeEventListener('abort', abortRequest);
    };
    const resolveOnce = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const rejectOnce = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const abortRequest = () => xhr.abort();

    try {
      xhr.open(method, url, true);
      xhr.withCredentials = credentials === 'include';
      new Headers(headers).forEach((value, name) => {
        xhr.setRequestHeader(name, value);
      });

      if (onUploadProgress) {
        xhr.upload.addEventListener('progress', onUploadProgress);
      }
      if (onUploadComplete) {
        xhr.upload.addEventListener('load', onUploadComplete, { once: true });
      }

      xhr.addEventListener('load', () => {
        if (!xhr.status) {
          rejectOnce(new TypeError('Network request failed'));
          return;
        }

        const responseHeaders = new Headers();
        xhr.getAllResponseHeaders()
          .split(/\r?\n/)
          .filter(Boolean)
          .forEach((header) => {
            const separator = header.indexOf(':');
            if (separator > 0) {
              responseHeaders.append(
                header.slice(0, separator).trim(),
                header.slice(separator + 1).trim(),
              );
            }
          });

        const responseText = xhr.responseText;
        resolveOnce({
          ok: xhr.status >= 200 && xhr.status < 300,
          status: xhr.status,
          statusText: xhr.statusText,
          headers: responseHeaders,
          text: async () => responseText,
          json: async () => JSON.parse(responseText),
        });
      });
      xhr.addEventListener('error', () => {
        rejectOnce(new TypeError('Network request failed'));
      });
      xhr.addEventListener('timeout', () => {
        rejectOnce(new Error('The request timed out.'));
      });
      xhr.addEventListener('abort', () => {
        rejectOnce(new DOMException('The request was aborted.', 'AbortError'));
      });

      if (signal?.aborted) {
        rejectOnce(new DOMException('The request was aborted.', 'AbortError'));
        return;
      }
      signal?.addEventListener('abort', abortRequest, { once: true });
      xhr.send(body);
    } catch (error) {
      rejectOnce(error);
    }
  });
}
