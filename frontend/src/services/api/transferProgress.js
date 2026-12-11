export function createTransferProgressReporter(onProgress) {
  let startedAt = performance.now();
  let lastReportedAt = 0;
  let previousLoaded = 0;

  return ({ loaded = 0, total = 0, lengthComputable = false }) => {
    const now = performance.now();
    if (loaded < previousLoaded) {
      startedAt = now;
      previousLoaded = 0;
    }

    const hasTotal = lengthComputable && Number.isFinite(total) && total > 0;
    const elapsedSeconds = Math.max((now - startedAt) / 1000, 0.001);
    const bytesPerSecond = loaded / elapsedSeconds;
    const etaSeconds = hasTotal && bytesPerSecond > 0
      ? Math.ceil(Math.max(total - loaded, 0) / bytesPerSecond)
      : null;
    previousLoaded = loaded;

    if (now - lastReportedAt < 100 && (!hasTotal || loaded < total)) return;
    lastReportedAt = now;
    onProgress({
      loaded,
      total: hasTotal ? total : null,
      percent: hasTotal ? Math.min((loaded / total) * 100, 100) : null,
      etaSeconds,
    });
  };
}

export async function readResponseBlobWithProgress(
  response,
  onProgress,
  expectedBytes,
) {
  const contentLength = Number(response.headers.get('content-length'));
  const responseHasLength = Number.isFinite(contentLength) && contentLength > 0;
  const expectedLength = Number(expectedBytes);
  const hasExpectedLength = Number.isFinite(expectedLength) && expectedLength > 0;
  const total = responseHasLength
    ? contentLength
    : hasExpectedLength
      ? expectedLength
      : null;
  const reportProgress = createTransferProgressReporter(onProgress);
  const reader = response.body?.getReader();

  if (!reader) {
    const blob = await response.blob();
    reportProgress({
      loaded: blob.size,
      total: total || blob.size,
      lengthComputable: total !== null || blob.size > 0,
    });
    return blob;
  }

  const chunks = [];
  let loaded = 0;
  reportProgress({
    loaded,
    total,
    lengthComputable: total !== null,
  });

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      reportProgress({
        loaded,
        total,
        lengthComputable: total !== null,
      });
    }
  } finally {
    reader.releaseLock();
  }

  return new Blob(chunks, {
    type: response.headers.get('content-type') || '',
  });
}
