import { Module } from "@nestjs/common";

import { HealthController } from "./health.controller.js";
import { DependencyReadinessProbe, ReadinessProbe } from "./dependency-readiness.probe.js";

@Module({
  controllers: [HealthController],
  providers: [
    DependencyReadinessProbe,
    { provide: ReadinessProbe, useExisting: DependencyReadinessProbe },
  ],
})
export class HealthModule {}
