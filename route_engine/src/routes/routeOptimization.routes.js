import { Router } from 'express';
import { optimizeRoute, reroute, getAdminRoute, getUserRoute } from '../controllers/routeOptimization.controller.js';
import { authenticate, requireRoles } from '../middleware/auth.middleware.js';

const router = Router();

// POST /api/routes/optimize
router.post('/optimize', optimizeRoute);

// POST /api/routes/reroute
router.post('/reroute', reroute);

// GET /api/routes/admin/:missionId (ADMIN role only)
router.get('/admin/:missionId', authenticate, requireRoles(['ADMIN']), getAdminRoute);

// GET /api/routes/user/:missionId (Authenticated user / citizen / responder / admin)
router.get('/user/:missionId', authenticate, requireRoles(['USER', 'CITIZEN', 'RESPONDER', 'ADMIN']), getUserRoute);

export default router;


