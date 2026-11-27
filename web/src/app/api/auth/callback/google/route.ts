import type { NextRequest } from "next/server";
import { handleCallback } from "@/lib/auth/callback";

export const GET = (req: NextRequest) => handleCallback("google", req);
