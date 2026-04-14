using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Node.Command.Create;
using Todo.Backend.Application.Features.Node.Query.List;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers
{
    public class NodeController : ApiController
    {
        public NodeController(IMediator mediator) : base(mediator)
        {
        }

        [HttpGet]
        public async Task<IActionResult> GetList(Guid boardId, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(
                new ListNodeQuery(boardId),
                cancellationToken);

            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateNodeCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
    }
}