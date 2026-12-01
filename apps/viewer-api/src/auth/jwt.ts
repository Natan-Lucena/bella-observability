import { jwtVerify, SignJWT } from "jose";

/** Validade do token do painel (decisão Q32). */
export const JWT_TTL = "7d";

/** Emite e confere os JWT do painel (HS256, stateless: decisão Q23). */
export class JwtService {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  sign(userId: string): Promise<string> {
    return new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(JWT_TTL)
      .sign(this.key);
  }

  /** Devolve o `userId` do token, ou `undefined` se ele for inválido ou estiver vencido. */
  async verify(token: string): Promise<string | undefined> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ["HS256"] });
      return payload.sub;
    } catch {
      return undefined;
    }
  }
}
