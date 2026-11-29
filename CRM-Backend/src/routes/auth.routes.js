import { Router } from 'express'
import * as authController from '../controllers/auth.controller.js'
import { requireAuth } from '../middleware/requireAuth.js'

const authRoutes = Router()

authRoutes.post('/login', authController.login)
authRoutes.post('/logout', authController.logout)
authRoutes.get('/me', requireAuth, authController.me)

export default authRoutes
