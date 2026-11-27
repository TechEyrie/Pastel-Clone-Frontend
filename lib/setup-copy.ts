export const LOCAL_ENV = `MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/eyrie?retryWrites=true&w=majority
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/YOUR_ID
IMAGEKIT_PUBLIC_KEY=public_xxxxxxxxxxxxxxxx
IMAGEKIT_PRIVATE_KEY=private_xxxxxxxxxxxxxxxx
IMAGEKIT_FOLDER=/eyrie`;

export const RENDER_ENV = `MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/eyrie
IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/YOUR_ID
IMAGEKIT_PUBLIC_KEY=public_xxxxxxxxxxxxxxxx
IMAGEKIT_PRIVATE_KEY=private_xxxxxxxxxxxxxxxx
IMAGEKIT_FOLDER=/eyrie
PUBLIC_API_ORIGIN=https://eyrie-canvas-api.onrender.com
ALLOWED_ORIGINS=https://your-app.vercel.app,https://*.vercel.app`;

export const VERCEL_ENV = `NEXT_PUBLIC_API_URL=https://eyrie-canvas-api.onrender.com`;
