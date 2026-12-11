// عنوان الـ backend.
// الافتراضي: نفس السيرفر اللي جات منه الصفحة (localhost:8080 أو الرابط الأونلاين).
// لو انفتحت الصفحة كملف مباشر أو من سيرفر تطوير ثاني (مثل Live Server في VS Code) نوجّه الطلبات لـ http://localhost:8080
const BACKEND_PORT = '8080';
const DEV_PORTS = ['5500', '5501', '5173', '3000'];
const isHttp = location.protocol.startsWith('http');
const servedByBackend = isHttp && !DEV_PORTS.includes(location.port);
export const API_BASE = window.LAMMA_API_BASE ?? (servedByBackend ? '' : `http://localhost:${BACKEND_PORT}`);
