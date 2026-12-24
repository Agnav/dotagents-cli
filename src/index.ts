#!/usr/bin/env node
import { Command } from 'commander';

const program = new Command();

program
  .name('dev-cli')
  .description(
    'Download and install selected resources from a remote GitHub-backed registry.',
  );

program.parse(process.argv);
