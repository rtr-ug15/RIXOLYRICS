import {createApiApp} from '../serverApp';

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = createApiApp();

export default app;
