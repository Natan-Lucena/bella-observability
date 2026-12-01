// Função serverless da Vercel: a Viewer API empacotada (apps/viewer-api, `pnpm build`).
// O vercel.json manda /api, /v1 e /health para cá; o resto do site é o front estático.
import bundle from "../apps/viewer-api/dist/vercel.cjs";

export default bundle.default ?? bundle;
