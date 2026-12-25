# Security

This page says how to report a security problem in Purrlord. Please do it in private: open [Report a vulnerability](https://github.com/purrlord/purrlord/security/advisories/new) on GitHub. Only the maintainers see the report, and the talk about it stays there until there is a fix.

Say which version you have, what somebody could do with the problem, and how to see it happen. Leave out session records and anything else from your own conversations. The project is kept up by one person in spare time, so an answer can take some days.

Fixes go into the newest version. Older ones do not get their own.

## What is worth a report

The app reads the records of coding agents, which contain private conversations, and it can bring terminal windows to the front. These would be serious:

- something from a record, such as a session's name or a folder, that gets a command run or a wrong link opened
- anything read from a record that leaves the computer or ends up in a file others can read
- a page or program that can talk to the app and make it do something

A cat that shows the wrong state is an ordinary bug and belongs in the [issues](https://github.com/purrlord/purrlord/issues).
