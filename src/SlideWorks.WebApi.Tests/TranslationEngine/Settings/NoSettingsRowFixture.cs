using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

// With no Translation:DefaultModel there is no settings row until the first PUT /default, so both writes meet no row (C4): a
// remove has none to write first, and a set-default inserts it. Each order of the two still ends with a live default.
public abstract class NoSettingsRowFixture : TranslationSettingsFixture
{
    protected readonly HostedModelReadHook _reads = new();
    protected readonly TransactionStartGate _transactions = new();

    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = base.ExtraConfig;
            config.Remove("Translation:DefaultModel");
            config["Translation:OpenRouter:ApiKey"] = "sk-or-v1-test";
            return config;
        }
    }

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        _reads.AddTo(services);
        _transactions.AddTo(services);
    };

    [SetUp]
    public void NewGates()
    {
        _reads.NewGate();
        _transactions.NewGate();
    }

    [TearDown]
    public void ReleaseGates()
    {
        _reads.Gate.Release();
        _transactions.Gate.Release();
    }
}
