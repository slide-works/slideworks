// Test classes run in parallel, and the tests inside one class run one after another: every fixture has its own app and
// database (ApiTestFixture), so classes share nothing. A class that swaps process-wide state, or that measures how fast the
// API answers under load, carries [NonParallelizable] and runs on its own after the others.
// Four workers match a GitHub-hosted runner's 4 vCPUs; NUnit.NumberOfTestWorkers overrides it (tools/agent uses 3).
[assembly: Parallelizable(ParallelScope.Fixtures)]
[assembly: LevelOfParallelism(4)]
