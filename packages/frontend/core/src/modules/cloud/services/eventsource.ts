import { Service } from '@toeverything/infra';

import type { ServerService } from './server';

export class EventSourceService extends Service {
  constructor(private readonly serverService: ServerService) {
    super();
  }

  eventSource = (url: string, eventSourceInitDict?: EventSourceInit) => {
    // In dev mode with empty baseUrl, use relative paths to enable webpack proxy
    const baseUrl = this.serverService.server.baseUrl;
    const eventSourceUrl = baseUrl === '' ? url : new URL(url, baseUrl).toString();
    return new EventSource(eventSourceUrl, eventSourceInitDict);
  };
}
