# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private vulnerability reporting: the **Security** tab of this repository, then **Report a vulnerability**. Include the version, your operating system, the steps to reproduce and the impact you see.

You will get a first reply within a few days. Please give us reasonable time to fix the problem before you disclose it.

## What is in scope

- Provider keys or other secrets leaving the OS-protected vault, or reaching the renderer, logs, project files or events.
- A way for the renderer or a project file to run code or read files outside what Kine allows (`app-media://` and the typed bridge are the only paths).
- Anything that sends data to a destination other than the services the user chose (see "What leaves your machine" in the README).

Kine has no server and no telemetry, so there is nothing hosted to attack.
