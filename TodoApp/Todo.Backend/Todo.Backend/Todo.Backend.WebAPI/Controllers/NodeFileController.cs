using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.NodeFile.Command.Delete;
using Todo.Backend.Application.Features.NodeFile.Command.Upload;
using Todo.Backend.Application.Features.NodeFile.Query.GetFile;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers;

public class NodeFileController : ApiController
{
    public NodeFileController(IMediator mediator) : base(mediator) { }

    /// <summary>Upload a file and attach it to a node. Returns file metadata (no binary).</summary>
    [HttpPost]
    public async Task<IActionResult> Upload(UploadNodeFileCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    /// <summary>Download file binary as base64. Frontend converts to Blob URL.</summary>
    [HttpGet]
    public async Task<IActionResult> Download([FromQuery] Guid fileId, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetNodeFileQuery(fileId), ct);
        return StatusCode(res.StatusCode, res);
    }

    /// <summary>Soft-delete a file record.</summary>
    [HttpPost]
    public async Task<IActionResult> Delete(DeleteNodeFileCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }
}
