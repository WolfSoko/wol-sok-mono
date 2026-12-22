import { createCdkApp } from '@wolsok/infra-cdk-app';
import { createPortfolioStack } from './portfolio.stack';

const app = createCdkApp('Portfolio');

createPortfolioStack(app, 'dist/apps/portfolio');
