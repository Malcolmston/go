'use client';

import { useEffect, useRef } from 'react';
import type { PortCIModel } from '../../services/shared/portci-model.mjs';
import { mountPortCI } from '../../services/shared/portci-view.mjs';

export function PortCIFlow({ model }: { model: PortCIModel }) {
  const host = useRef<HTMLDivElement>(null);
  // Keep pan and replay state across unrelated rerenders of the Git browser.
  const serialized = JSON.stringify(model);
  useEffect(() => {
    if (host.current) return mountPortCI(host.current, JSON.parse(serialized));
  }, [serialized]);
  return <div ref={host} className="portci-host" />;
}
