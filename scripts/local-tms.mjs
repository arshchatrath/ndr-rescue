// A local TMS on port 4010 for development: TMS_URL=http://127.0.0.1:4010 npm run dev
import { startFakeTms } from '../test/fake-tms.mjs';
const tms = await startFakeTms({ port: 4010 });
const reasons = ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'COD_NOT_READY', 'CUSTOMER_REFUSED', 'FUTURE_DELIVERY_REQUESTED'];
for (let i = 0; i < 70; i++)
  tms.add({ ndr_id: `NDR${i}`, awb: `DLV${100000 + i}`, brand: ['Plum', 'Snitch', 'Wakefit'][i % 3], reason_code: reasons[i % 5], courier_remark: 'Local test', attempt_no: 1 + (i % 2), attempted_at: new Date(Date.now() - i * 40 * 6e4).toISOString(),
    payment_mode: 'COD', cod_amount: 299 + i * 10, customer: { name: ['Ravi Kumar', 'Meena Iyer', 'Farah Khan'][i % 3], phone: `90000${String(10000 + i)}`, preferred_language: [null, 'en', 'hi', 'ta'][i % 4] },
    address: { line1: `${i + 1}, Test Lane`, city: ['Mumbai', 'Chennai', 'Delhi'][i % 3], pincode: '400013' }, items: [{ sku: 'S', name: 'Kurta', qty: 1 }] });
setInterval(() => { if (Math.random() < 0.3) tms.faults.push(['error', 'lost', 'drop'][Math.floor(Math.random() * 3)]); }, 4000);
console.log(tms.url);
