using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Project.Command.Create;
using Todo.Backend.Application.Features.Project.Query.List;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers
{
    public class ProjectController : ApiController
    {
        public ProjectController(IMediator mediator) : base(mediator)
        {
        }

        [HttpGet]
        public async Task<IActionResult> GetList(Guid userId, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(
                new ListProjectQuery(userId),
                cancellationToken);

            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateProjectCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
    }
}