export async function handleResponse(res) {
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const message = (isJson && data?.message) || `Lỗi ${res.status}: ${res.statusText}`;
    const error = new Error(message);
    error.status = res.status;
    if (isJson) {
      error.code = data?.code;
      error.resetToken = data?.resetToken;
    }
    throw error;
  }
  return data;
}
