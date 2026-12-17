import express, { type Express } from 'express';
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
} from './apiHandlers';

export function registerApiRoutes(app: Express): void {
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (req, res) => void handleHealth(req, res));

  // Researcher Mode Password Gate (verified strictly on server; Bearer token stored in React memory only)
  app.get('/api/researcher/status', (req, res) => void handleResearcherStatus(req, res));
  app.post('/api/researcher/setup', (req, res) => void handleResearcherSetup(req, res));
  app.post('/api/researcher/verify', (req, res) => void handleResearcherVerify(req, res));
  app.get('/api/researcher/session', (req, res) => void handleResearcherSession(req, res));

  // Kemendagri / BMKG adm4 Region Proxy Routes
  app.get('/api/wilayah/provinces', (req, res) => void handleWilayahProvinces(req, res));
  app.get('/api/wilayah/regencies/:provinceCode', (req, res) => void handleWilayahRegencies(req, res));
  app.get('/api/wilayah/districts/:regencyCode', (req, res) => void handleWilayahDistricts(req, res));
  app.get('/api/wilayah/villages/:districtCode', (req, res) => void handleWilayahVillages(req, res));
  app.get('/api/wilayah/bmkg-lokasi/:adm4', (req, res) => void handleWilayahBmkgLokasi(req, res));

  // Geolocation, Google Maps short-link resolver, Hybrid BMKG + Open-Meteo Weather, Gemini Photo Screening
  app.get('/api/location/ip', (req, res) => void handleLocationIp(req, res));
  app.get('/api/maps/resolve', (req, res) => void handleMapsResolve(req, res));
  app.get('/api/weather', (req, res) => void handleWeather(req, res));
  app.post('/api/coffee-doctor/analyze-photo', (req, res) => void handleAnalyzeCoffeePhoto(req, res));

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });
}

export function createApiApp(): Express {
  const app = express();
  registerApiRoutes(app);
  return app;
}
