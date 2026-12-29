import { Router } from 'express';
import { listCatalogue, addCatalogueProduct, updateCatalogueProduct, verifyCatalogueProduct } from '../controllers/catalogue.js';
import { allowRoles } from '../middleware/auth.js';

const r = Router();
r.get('/', listCatalogue);
r.post('/', allowRoles('admin', 'reviewer', 'operator'), addCatalogueProduct);
r.patch('/:id', allowRoles('admin'), updateCatalogueProduct);
r.patch('/:id/verify', allowRoles('admin'), verifyCatalogueProduct);
export default r;
