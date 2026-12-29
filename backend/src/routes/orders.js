import { Router } from 'express';
import { listOrders, extractOrder, createOrder, updateOrder, changeStatus } from '../controllers/orders.js';

const r = Router();
r.get('/', listOrders);
r.post('/extract', extractOrder);
r.post('/', createOrder);
r.patch('/:id', updateOrder);
r.patch('/:id/status', changeStatus);
export default r;
