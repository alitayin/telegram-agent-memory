# Legacy Modules

This directory contains the older generic-memory platform code that is no longer part of the supported Telegram product path.

It includes the historical storage, search, vector, and multi-layer intelligence modules, along with their older tests.

Boundary rules:

- do not add new product features here
- do not import these modules from the package root
- do not treat these tests as the default product-quality gate

The active product surface lives under [src/index.ts](/Users/gongdongjie/Downloads/learn/src/index.ts) and [src/telegram](/Users/gongdongjie/Downloads/learn/src/telegram).
