// Shared, fixed-voice pronunciation audio for signed-in devices.
const SUPABASE_URL = 'https://xnwfzpbbaburejxwszqn.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_GtSF7KWERy3oNbFYmUah7w_GL64Yxrs';
const HF_SPEECH_URL = 'https://router.huggingface.co/v1/audio/speech';
const TTS_MODEL = 'hexgrad/Kokoro-82M';
const MAX_TEXT_LENGTH = 180;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const requestWindows = new Map();

function reply(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store, max-age=0');
  res.setHeader('pragma', 'no-cache');
  res.end(JSON.stringify(body));
}

function allowRequest(userId) {
  const now = Date.now();
  let windowState = requestWindows.get(userId);
  if (!windowState || now - windowState.startedAt >= 60000) {
    windowState = { startedAt: now, count: 0 };
    requestWindows.set(userId, windowState);
  }
  if (windowState.count >= 60) return false;
  windowState.count++;
  if (requestWindows.size > 5000) {
    for (const [key, value] of requestWindows) {
      if (now - value.startedAt >= 60000) requestWindows.delete(key);
    }
  }
  return true;
}

async function verifyUser(authorization) {
  if (!/^Bearer\s+\S+$/i.test(authorization)) return null;
  const response = await fetch(SUPABASE_URL + '/auth/v1/user', {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization },
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user && typeof user.id === 'string' ? user : null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST');
    return reply(res, 405, { error: 'Chỉ hỗ trợ yêu cầu POST.' });
  }
  const origin = req.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host) return reply(res, 403, { error: 'Yêu cầu không hợp lệ.' });
    } catch (_) {
      return reply(res, 403, { error: 'Yêu cầu không hợp lệ.' });
    }
  }

  let user;
  try {
    user = await verifyUser(String(req.headers.authorization || ''));
  } catch (_) {
    return reply(res, 503, { error: 'Không kiểm tra được phiên đăng nhập lúc này.' });
  }
  if (!user) return reply(res, 401, { error: 'Hãy đăng nhập để dùng giọng đọc đồng nhất.' });
  if (!allowRequest(user.id)) return reply(res, 429, { error: 'Bạn đang nghe quá nhanh. Hãy thử lại sau một phút.' });

  const token = String(process.env.HF_TOKEN || '').trim();
  if (!token) return reply(res, 503, { error: 'Chưa cấu hình HF_TOKEN trên Vercel.' });

  let body = req.body;
  try {
    if (typeof body === 'string') body = JSON.parse(body);
  } catch (_) {
    return reply(res, 400, { error: 'Dữ liệu từ vựng không hợp lệ.' });
  }
  const text = String(body?.text || '').trim();
  const language = String(body?.language || '') === 'en-GB' ? 'en-GB' : 'en-US';
  const requestedSpeed = Number(body?.speed);
  const speed = Number.isFinite(requestedSpeed)
    ? Math.max(0.75, Math.min(1.25, requestedSpeed === 1 ? 0.95 : requestedSpeed))
    : 0.95;
  if (!text || text.length > MAX_TEXT_LENGTH || /[\u0000-\u001f]/.test(text)) {
    return reply(res, 400, { error: 'Từ hoặc cụm từ quá dài hoặc không hợp lệ.' });
  }

  let upstream;
  try {
    upstream = await fetch(HF_SPEECH_URL, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
        accept: 'audio/mpeg'
      },
      body: JSON.stringify({
        model: TTS_MODEL,
        input: text,
        voice: language === 'en-GB' ? 'bf_emma' : 'af_heart',
        response_format: 'mp3',
        speed
      }),
      signal: AbortSignal.timeout(25000)
    });
  } catch (_) {
    return reply(res, 502, { error: 'Không kết nối được dịch vụ phát âm.' });
  }
  if (!upstream.ok) {
    let message = 'Dịch vụ phát âm chưa sẵn sàng.';
    const detail = await upstream.text().catch(() => '');
    try {
      const data = JSON.parse(detail);
      const candidates = [data?.error, data?.message, data?.detail];
      const textError = candidates.find(value => typeof value === 'string')
        || candidates.map(value => value && typeof value === 'object' ? value.message : '').find(value => typeof value === 'string');
      if (textError) message = textError.slice(0, 180);
    } catch (_) {}
    console.warn('[speak-vocabulary] provider rejected request', upstream.status);
    return reply(res, 502, { error: message, providerStatus: upstream.status });
  }

  let audio;
  try {
    audio = Buffer.from(await upstream.arrayBuffer());
  } catch (_) {
    return reply(res, 502, { error: 'Không đọc được âm thanh từ dịch vụ.' });
  }
  if (!audio.length || audio.length > MAX_AUDIO_BYTES) {
    return reply(res, 502, { error: 'Âm thanh trả về không hợp lệ.' });
  }
  const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
  if (!contentType.startsWith('audio/')) return reply(res, 502, { error: 'Dịch vụ không trả về âm thanh.' });

  res.statusCode = 200;
  res.setHeader('content-type', contentType || 'audio/mpeg');
  res.setHeader('content-length', String(audio.length));
  res.setHeader('cache-control', 'private, no-store, max-age=0');
  res.setHeader('pragma', 'no-cache');
  return res.end(audio);
}
