import { handler } from '../_shared/runtime.ts'

Deno.serve(req => handler(req, false))
