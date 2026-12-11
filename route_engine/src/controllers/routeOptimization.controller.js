import { z } from 'zod';
import { optimizeRoutePipeline } from '../services/routeOptimization.service.js';
import { evaluateAndReroute } from '../services/rerouting.service.js';
import { getMissionRouteState } from '../services/missionTracking.service.js';
import { getAdminRouteAnalysis, getUserRouteResult } from '../services/routeQuery.service.js';

const optimizeRouteSchema = z.object({
  source: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180)
  }),
  destination: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180)
  }),
  resourceId: z.string().optional(),
  resourceType: z.string().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  missionId: z.string().optional(),
  hazards: z.array(z.object({
    id: z.string().optional(),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    conditionType: z.string().optional(),
    type: z.string().optional(),
    status: z.string().optional(),
    source: z.string().optional(),
    confidence: z.string().optional(),
    street: z.string().optional(),
    description: z.string().optional()
  })).optional(),
  options: z.object({
    corridorToleranceMeters: z.number().positive().optional(),
    hazards: z.array(z.any()).optional()
  }).optional()
});

export const optimizeRoute = async (req, res, next) => {
  try {
    const validatedData = optimizeRouteSchema.parse(req.body);
    
    // Execute route optimization pipeline
    const result = await optimizeRoutePipeline(validatedData);

    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        error: 'Validation Error',
        details: error.errors
      });
    }
    next(error);
  }
};

const rerouteSchema = z.object({
  missionId: z.string().min(1).optional(),
  currentRoute: z.object({
    routeId: z.string(),
    encodedPolyline: z.string().optional(),
    distanceMeters: z.number().optional(),
    durationSeconds: z.number().optional()
  }).optional(),
  source: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180)
  }).optional(),
  destination: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180)
  }).optional(),
  resourceType: z.string().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  currentBackups: z.array(z.any()).optional()
});

export const reroute = async (req, res, next) => {
  try {
    const validatedData = rerouteSchema.parse(req.body);

    let { missionId, currentRoute, source, destination, resourceType, priority, currentBackups } = validatedData;

    // If missionId provided, hydrate state from database if fields missing
    if (missionId && (!currentRoute || !source || !destination)) {
      const state = await getMissionRouteState(missionId);
      if (!state) {
        return res.status(404).json({
          success: false,
          message: `Mission with ID ${missionId} not found`
        });
      }
      source = source || { latitude: state.sourceLatitude, longitude: state.sourceLongitude };
      destination = destination || { latitude: state.destinationLatitude, longitude: state.destinationLongitude };
      currentRoute = currentRoute || state.primaryRouteData;
      resourceType = resourceType || state.resourceType;
      priority = priority || state.priority;
      currentBackups = currentBackups || (state.backupRoutesData || []);
    }

    if (!currentRoute || !source || !destination) {
      return res.status(400).json({
        success: false,
        message: 'currentRoute, source, and destination are required (or a valid missionId)'
      });
    }

    const rerouteResult = await evaluateAndReroute({
      currentRoute,
      source,
      destination,
      resourceType: resourceType || 'DEFAULT',
      priority: priority || 'MEDIUM',
      missionId,
      currentBackups: currentBackups || []
    });

    res.status(200).json({
      success: true,
      data: rerouteResult
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        error: 'Validation Error',
        details: error.errors
      });
    }
    next(error);
  }
};

/**
 * GET /api/routes/admin/:missionId
 * Retrieves full candidate route analysis, rejection reasons, geometries, scores for Admin.
 */
export const getAdminRoute = async (req, res, next) => {
  try {
    const { missionId } = req.params;
    if (!missionId) {
      return res.status(400).json({
        success: false,
        message: 'missionId parameter is required'
      });
    }

    const analysis = await getAdminRouteAnalysis(missionId);
    if (!analysis) {
      return res.status(404).json({
        success: false,
        message: `No route analysis found for mission ${missionId}`
      });
    }

    res.status(200).json({
      success: true,
      data: analysis
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/routes/user/:missionId
 * Retrieves ONLY selected route information for the authenticated user frontend.
 * Never exposes rejected routes, rejection reasons, or score internals.
 */
export const getUserRoute = async (req, res, next) => {
  try {
    const { missionId } = req.params;
    if (!missionId) {
      return res.status(400).json({
        success: false,
        message: 'missionId parameter is required'
      });
    }

    const routeData = await getUserRouteResult(missionId);
    if (!routeData) {
      return res.status(404).json({
        success: false,
        message: `No selected route found for mission ${missionId}`
      });
    }

    // Authorization check: if non-admin and resourceId is bound, ensure user context matches if specified
    if (req.user && req.user.role !== 'ADMIN') {
      const allowedRoles = ['USER', 'CITIZEN', 'RESPONDER'];
      const userRole = (req.user.role || '').toUpperCase();
      if (!allowedRoles.includes(userRole)) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: not authorized to view route'
        });
      }
      // If user has specific resource assignment/id, ensure they can only access their assigned mission
      if (req.user.resourceId && routeData.resourceId && req.user.resourceId !== routeData.resourceId) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: you are not assigned to this mission'
        });
      }
    }

    res.status(200).json({
      success: true,
      data: routeData
    });
  } catch (error) {
    next(error);
  }
};



