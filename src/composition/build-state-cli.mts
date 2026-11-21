#!/usr/bin/env node
import { recoverHarnessBuildState } from "../application/build-state-recovery.mts";

recoverHarnessBuildState(process.cwd())
  .then((result) => console.log(JSON.stringify(result, null, 2)))
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exitCode = 1;
  });
