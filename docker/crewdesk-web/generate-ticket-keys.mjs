// Prints a new ES256 key pair for remote connection tickets as shell assignments. The entrypoint
// keeps the output in the data volume, so the keys stay the same across restarts.
import { generateKeyPairSync, randomBytes } from "node:crypto";

const kid = process.argv[2] || "crewdesk-1";
const meta = { kid, alg: "ES256", use: "sig" };
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const privateJwk = JSON.stringify({ ...privateKey.export({ format: "jwk" }), ...meta });
const publicJwks = JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), ...meta }] });
const secret = () => randomBytes(48).toString("base64url");
console.log(`REMOTE_TICKET_KEY_ID='${kid}'`);
console.log(`REMOTE_TICKET_PRIVATE_JWK='${privateJwk}'`);
console.log(`REMOTE_TICKET_PUBLIC_JWKS='${publicJwks}'`);
console.log(`SKILLS_ADMIN_TOKEN='${secret()}'`);
console.log(`SITE_REPORT_HASH_SECRET='${secret()}'`);
console.log(`COMPANY_SIGN_IN_SECRET='${secret()}'`);
console.log(`SERVER_CLAIMS_ADMIN_TOKEN='${secret()}'`);
console.log(`WORKSPACE_KEY_SECRET='${secret()}'`);
