import { handleSignup } from '../_shared/handlers.ts';
import { servePublic } from '../_shared/server.ts';

servePublic(handleSignup);
