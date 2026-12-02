import { authFetch } from '../../services/api/client';

export function getExamApi(accessToken) {
  return authFetch('/user/exam', accessToken);
}

export function submitExamApi(accessToken, attemptId, answers) {
  return authFetch('/user/exam/submit', accessToken, {
    method: 'POST',
    body: JSON.stringify({ attemptId, answers }),
  });
}
