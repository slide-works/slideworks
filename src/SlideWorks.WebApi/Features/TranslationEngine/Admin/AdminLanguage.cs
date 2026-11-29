namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// One language of the catalogue, in catalogue order, for the pickers, the pair rows and the map.
public sealed record AdminLanguage(string Code, string Name, string EnglishName);
