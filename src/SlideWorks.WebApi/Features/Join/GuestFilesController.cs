using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.DeckFiles.Room;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Join;

// A guest's files (SW-569 C11). Anonymous: the join code and the phone's cookies, or a link's token, are the credential.
[Route("api/join")]
[Route("{lang:uiLanguage}/api/join")]
[DeckFileErrors]
[AllowAnonymous]
public class GuestFilesController(IGuestFiles files) : ApiControllerBase
{
    [HttpGet("{code}/files")]
    [ProducesResponseType<GuestFilesView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public Task<GuestFilesView> List(string code, string? lang)
        => files.ListAsync(code, lang is null ? null : UiLanguageRouteConstraint.CodeOf(lang), Request, Response, HttpContext.RequestAborted);

    [HttpGet("{code}/files/{file}/content")]
    [ProducesResponseType<FileResult>(StatusCodes.Status200OK, "application/octet-stream", "text/plain")]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<PageFileResult> GetContent(string code, string file)
        => Download(await files.OpenAsync(code, file, Request, Response, HttpContext.RequestAborted));

    [HttpPost("{code}/files/{file}/link")]
    [ProducesResponseType<GuestFileLink>(StatusCodes.Status200OK)]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public Task<GuestFileLink> Link(string code, string file) => files.LinkAsync(code, file, Request, Response, HttpContext.RequestAborted);

    [HttpGet("downloads/{token}")]
    [ProducesResponseType<FileResult>(StatusCodes.Status200OK, "application/octet-stream", "text/plain")]
    [ProducesResponseType<DeckFileErrorResponse>(StatusCodes.Status404NotFound)]
    public async Task<PageFileResult> GetDownload(string token) => Download(await files.OpenLinkAsync(token, HttpContext.RequestAborted));

    private static PageFileResult Download(GuestFileContent content)
        => new(content.Name, DeckFileStore.CONTENT_TYPE, content.Content, new EntityTagHeaderValue($"\"{content.VersionId:N}\""));
}
