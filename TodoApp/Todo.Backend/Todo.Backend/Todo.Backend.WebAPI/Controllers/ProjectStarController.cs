using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.ProjectStar.Command.Star;
using Todo.Backend.Application.Features.ProjectStar.Command.Unstar;
using Todo.Backend.Application.Features.ProjectStar.Command.UpdateOrder;
using Todo.Backend.Application.Features.ProjectStar.Query.GetStarred;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers;

public class ProjectStarController : ApiController
{
    public ProjectStarController(IMediator mediator) : base(mediator) { }

    [HttpPost]
    public async Task<IActionResult> Star(StarProjectCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> Unstar(UnstarProjectCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpGet]
    public async Task<IActionResult> GetStarred(CancellationToken ct)
    {
        var res = await _mediator.Send(new GetStarredProjectsQuery(), ct);
        return StatusCode(res.StatusCode, res);
    }

    [HttpPost]
    public async Task<IActionResult> UpdateOrder(UpdateStarredProjectOrderCommand request, CancellationToken ct)
    {
        var res = await _mediator.Send(request, ct);
        return StatusCode(res.StatusCode, res);
    }
}
