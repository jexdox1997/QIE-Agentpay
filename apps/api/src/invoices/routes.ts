import express, { type Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errors.js';
import { InvoiceService } from './service.js';
import { invoiceId, valid } from './validation.js';
import {ApiSecurity} from '../security.js';
import {z} from 'zod';

export function invoiceRoutes(service: InvoiceService, botToken: string | undefined,security=new ApiSecurity()) {
  const router = express.Router({caseSensitive:true,strict:true});
  const trusted = (req: Request) => {
    const actual = Buffer.from(req.headers.authorization ?? ''); const expected = Buffer.from(`Bearer ${botToken ?? ''}`);
    return !!botToken && actual.length === expected.length && timingSafeEqual(actual, expected);
  };
  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.originalUrl.includes('?')) return next(new ApiError(400, 'UNSUPPORTED_INPUT', 'Query parameters are not accepted.'));
    if (!['GET', 'POST'].includes(req.method)) return next(new ApiError(405, 'METHOD_NOT_ALLOWED', 'Use GET or POST.'));
    if (req.method === 'GET' && (req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? 0) > 0)) {
      return next(new ApiError(400, 'UNSUPPORTED_INPUT', 'GET bodies are not accepted.'));
    }
    if (req.method === 'POST' && req.headers.origin && req.headers.origin !== new URL(service.webOrigin).origin) {
      return next(new ApiError(403, 'INVALID_ORIGIN', 'Cross-origin requests are not accepted.'));
    }
    if (req.method === 'POST' && !req.is('application/json')) return next(new ApiError(415, 'JSON_REQUIRED', 'Use application/json.'));
    next();
  });
  router.use(express.json({ limit: '8kb', strict: true }));
  router.get('/api/invoice-config', (_req, res) => res.json(service.config()));
  router.post('/api/invoices/prepare', security.endpoint(req=>service.prepare(req.body,trusted(req)),201));
  router.get('/api/invoices/:invoiceId', security.endpoint(req=>service.read(req.params.invoiceId)));
  router.get('/api/invoices/:invoiceId/status', security.endpoint(req=>service.read(req.params.invoiceId)));
  router.get('/api/invoices/:invoiceId/payment', security.endpoint(req=>service.payment(req.params.invoiceId)));
  router.post('/api/invoices/:invoiceId/estimate', security.endpoint(req=>service.estimate(req.params.invoiceId,req.body)));
  router.post('/api/invoices/:invoiceId/provider-diagnostics', security.endpoint(req=>service.providerDiagnostics(req.params.invoiceId,req.body)));
  router.post('/api/invoices/:invoiceId/local-compatibility', security.endpoint(req=>service.localCompatibility(req.params.invoiceId,req.body)));
  router.post('/api/invoices/:invoiceId/transactions', security.endpoint(req=>service.submit(req.params.invoiceId,req.body),202));
  router.post('/api/invoices/:invoiceId/authorize-notifications', security.endpoint(req=>service.authorize(req.params.invoiceId,req.body)));
  router.use('/internal', (req, _res, next) => trusted(req) ? next() : next(new ApiError(403, 'BOT_AUTH_REQUIRED', 'Trusted bot authentication required.')));
  router.post('/internal/notifications/claim', security.endpoint(()=>service.claimNotifications()));
  router.post('/internal/preparations/cleanup',security.endpoint(req=>service.cleanup(req.body)));
  for(const action of ['acquire','renew','release']as const)router.post('/internal/bot-lease/'+action,security.endpoint(req=>{
    const {owner}=valid(z.object({owner:z.uuid()}).strict(),req.body);
    if(!service.store.lease(owner,action))throw new ApiError(409,'POLLER_LEASE_BUSY','Polling ownership is unavailable.');
    return{owned:action!=='release',ttlMs:120000};
  }));
  router.post('/internal/notifications/:invoiceId/ack', (req, res) => {
    service.store.ack(valid(invoiceId, req.params.invoiceId)); res.json({ acknowledged: true });
  });
  return router;
}
