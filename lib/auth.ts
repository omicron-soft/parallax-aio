import NextAuth from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { db } from "./db";
import { isAllowedProfile, oidcProvider } from "./oidc";

// Sign-in is an OpenID Connect provider (lib/oidc.ts). Google is not a
// sign-in: it is connected separately for Search Console (lib/google/connect.ts).

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(db),
  providers: [oidcProvider()],
  callbacks: {
    signIn({ profile }) {
      return isAllowedProfile(profile);
    },
    // With database sessions Auth.js passes the stored session and user rows
    // here; only these fields go to the browser (/api/auth/session).
    async session({ session, user }) {
      return {
        expires: session.expires,
        user: { id: user.id, name: user.name ?? null, email: user.email, image: user.image ?? null },
      };
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "database",
  },
  secret: process.env.NEXTAUTH_SECRET,
});
