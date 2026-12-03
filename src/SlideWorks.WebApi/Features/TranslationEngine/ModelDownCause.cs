namespace SlideWorks.WebApi.Features.TranslationEngine;

// Why a model is Down (SW-1261 C7). Every self-hosted model that fails its /health check is Unreachable.
public enum ModelDownCause { Unreachable, KeyRefused, OutOfCredit, NoKey, BadAnswer }
