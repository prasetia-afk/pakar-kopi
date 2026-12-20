import {
  handleAnalyzeCoffeePhoto,
  handleHealth,
  handleLocationIp,
  handleMapsResolve,
  handleResearcherSession,
  handleResearcherSetup,
  handleResearcherStatus,
  handleResearcherVerify,
  handleWeather,
  handleWilayahBmkgLokasi,
  handleWilayahDistricts,
  handleWilayahProvinces,
  handleWilayahRegencies,
  handleWilayahVillages,
  type NodeApiRequest,
  type NodeApiResponse,
} from '../../src/server/apiHandlers.js';

export interface CfPagesContext {
  request: Request;
  env: Record<string, string | undefined>;
}

const ENV_PASSTHROUGH_KEYS = [
  'RESEARCHER_MODE_PASSWORD',
  'RESEARCHER_SESSION_SECRET',
  'GEMINI_API_KEY',
  'CF_PAGES',
  'CF_PAGES_URL',
  'CF_PAGES_BRANCH',
] as const;

function syncCfEnvToProcess(env: Record<string, string | undefined> | undefined): void {
  if (!env || typeof process === 'undefined' || !process.env) return;
  for (const key of ENV_PASSTHROUGH_KEYS) {
    const val = env[key];
    if (typeof val === 'string' && val.length > 0 && !process.env[key]) {
      process.env[key] = val;
    }
  }
  if (!process.env.CF_PAGES) {
    process.env.CF_PAGES = '1';
  }
}

async function runNodeHandler(
  request: Request,
  handler: (req: NodeApiRequest, res: NodeApiResponse) => Promise<void>,
  params: Record<string, string> = {}
): Promise<Response> {
  const urlObj = new URL(request.url);
  const headersObj: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headersObj[key.toLowerCase()] = value;
  });
  if (!headersObj['x-forwarded-for'] && headersObj['cf-connecting-ip']) {
    headersObj['x-forwarded-for'] = headersObj['cf-connecting-ip'];
  }

  let parsedBody: unknown = {};
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const rawText = await request.text();
    parsedBody = rawText.trim().length > 0 ? rawText : {};
  }

  const queryObj: Record<string, string> = {};
  urlObj.searchParams.forEach((value, key) => {
    queryObj[key] = value;
  });

  const fakeReq = {
    method: request.method,
    url: `${urlObj.pathname}${urlObj.search}`,
    headers: headersObj,
    query: queryObj,
    params,
    body: parsedBody,
    ip: headersObj['cf-connecting-ip'] || headersObj['x-forwarded-for'] || 'cf',
  } as unknown as NodeApiRequest;

  let statusCode = 200;
  const responseHeaders = new Headers();
  let responseBody = '';

  const fakeRes = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      if (Array.isArray(value)) {
        responseHeaders.set(name, value.join(', '));
      } else {
        responseHeaders.set(name, String(value));
      }
    },
    end(chunk?: unknown) {
      if (typeof chunk === 'string') {
        responseBody = chunk;
      } else if (chunk !== undefined && chunk !== null) {
        responseBody = String(chunk);
      }
    },
  } as unknown as NodeApiResponse;

  await handler(fakeReq, fakeRes);
  if (!responseHeaders.has('Content-Type')) {
    responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
  }
  return new Response(responseBody, {
    status: statusCode,
    headers: responseHeaders,
  });
}

export async function onRequest(context: CfPagesContext): Promise<Response> {
  syncCfEnvToProcess(context.env);

  const url = new URL(context.request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = context.request.method.toUpperCase();

  if (path === '/api/health' && method === 'GET') {
    return runNodeHandler(context.request, handleHealth);
  }
  if (path === '/api/researcher/status' && method === 'GET') {
    return runNodeHandler(context.request, handleResearcherStatus);
  }
  if (path === '/api/researcher/setup' && method === 'POST') {
    return runNodeHandler(context.request, handleResearcherSetup);
  }
  if (path === '/api/researcher/verify' && method === 'POST') {
    return runNodeHandler(context.request, handleResearcherVerify);
  }
  if (path === '/api/researcher/session' && method === 'GET') {
    return runNodeHandler(context.request, handleResearcherSession);
  }

  if (path === '/api/wilayah/provinces' && method === 'GET') {
    return runNodeHandler(context.request, handleWilayahProvinces);
  }
  const regMatch = path.match(/^\/api\/wilayah\/regencies\/([^/]+)$/);
  if (regMatch && method === 'GET') {
    return runNodeHandler(context.request, handleWilayahRegencies, {
      provinceCode: decodeURIComponent(regMatch[1]),
    });
  }
  const distMatch = path.match(/^\/api\/wilayah\/districts\/([^/]+)$/);
  if (distMatch && method === 'GET') {
    return runNodeHandler(context.request, handleWilayahDistricts, {
      regencyCode: decodeURIComponent(distMatch[1]),
    });
  }
  const vilMatch = path.match(/^\/api\/wilayah\/villages\/([^/]+)$/);
  if (vilMatch && method === 'GET') {
    return runNodeHandler(context.request, handleWilayahVillages, {
      districtCode: decodeURIComponent(vilMatch[1]),
    });
  }
  const bmkgMatch = path.match(/^\/api\/wilayah\/bmkg-lokasi\/([^/]+)$/);
  if (bmkgMatch && method === 'GET') {
    return runNodeHandler(context.request, handleWilayahBmkgLokasi, {
      adm4: decodeURIComponent(bmkgMatch[1]),
    });
  }

  if (path === '/api/location/ip' && method === 'GET') {
    return runNodeHandler(context.request, handleLocationIp);
  }
  if (path === '/api/maps/resolve' && method === 'GET') {
    return runNodeHandler(context.request, handleMapsResolve);
  }
  if (path === '/api/weather' && method === 'GET') {
    return runNodeHandler(context.request, handleWeather);
  }
  if (path === '/api/coffee-doctor/analyze-photo' && method === 'POST') {
    return runNodeHandler(context.request, handleAnalyzeCoffeePhoto);
  }

  return new Response(JSON.stringify({ error: 'Endpoint API tidak ditemukan.' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
