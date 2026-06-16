using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.ProjectComment.Command.Create;
using Todo.Backend.Application.Features.ProjectComment.Command.Delete;
using Todo.Backend.Application.Features.ProjectComment.Command.Update;
using Todo.Backend.Application.Features.ProjectComment.Query.GetList;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers;

public class ProjectCommentController : ApiController
{
    public ProjectCommentController(IMediator mediator) : base(mediator) { }

    [HttpGet]
    public async Task<IActionResult> GetList([FromQuery] Guid projectId, CancellationToken ct)
    {
        var res = await _mediator.Send(new GetProjectCommentsQuery(projectId), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> Create(CreateProjectCommentCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> Update(UpdateProjectCommentCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> Delete(DeleteProjectCommentCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }
}
