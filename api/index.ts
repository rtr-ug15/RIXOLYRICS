import {handleApiDispatch, type ApiRequest, type ApiResponse} from './_lib/core.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleApiDispatch(req, res);
}
