using MediatR;
using Microsoft.AspNetCore.Components.Forms;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Node.Command.Delete;
using Todo.Backend.Application.Features.Project.Command.Create;
using Todo.Backend.Application.Features.Project.Command.Delete;
using Todo.Backend.Application.Features.Project.Command.Update;
using Todo.Backend.Application.Features.Project.Command.UpdateOrder;
using Todo.Backend.Application.Features.Project.Command.UpdateVisibility;
using Todo.Backend.Application.Features.Project.Query.Discover;
using Todo.Backend.Application.Features.Project.Query.Feed;
using Todo.Backend.Application.Features.Project.Query.List;
using Todo.Backend.Application.Features.Project.Query.Search;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers
{
    public class ProjectController : ApiController
    {
        public ProjectController(IMediator mediator) : base(mediator)
        {
        }

        [HttpGet]
        public async Task<IActionResult> GetList(CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(new ListProjectQuery(),cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateProjectCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
            
        [HttpPost]
        public async Task<IActionResult> Update(UpdateProjectCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request,cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
        [HttpPost]
        public async Task<IActionResult> Delete([FromBody] DeleteProjectCommand request,CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> UpdateVisibility(UpdateProjectVisibilityCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> UpdateOrder(UpdateProjectOrderCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpGet]
        public async Task<IActionResult> Discover([FromQuery] string? search, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(new DiscoverPublicProjectsQuery(search), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpGet]
        public async Task<IActionResult> GetFeed(
            [FromQuery] int page = 1, [FromQuery] int pageSize = 20, [FromQuery] string? tag = null,
            CancellationToken cancellationToken = default)
        {
            var response = await _mediator.Send(new GetProjectFeedQuery(page, pageSize, tag), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpGet]
        public async Task<IActionResult> Search(
            [FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, [FromQuery] string? tag = null,
            CancellationToken cancellationToken = default)
        {
            var response = await _mediator.Send(new SearchProjectsQuery(search, page, pageSize, tag), cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

    }
}