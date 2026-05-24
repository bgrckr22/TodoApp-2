using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Edge.Command.Create;
using Todo.Backend.Application.Features.Edge.Command.Delete;
using Todo.Backend.Application.Features.Edge.Command.Update;
using Todo.Backend.Application.Features.Edge.Query.List;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers
{
    public class EdgeController : ApiController
    {
        public EdgeController(IMediator mediator) : base(mediator)
        {
        }

        [HttpGet]
        public async Task<IActionResult> GetList(Guid boardId,CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(new ListEdgeQuery(boardId),cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateEdgeCommand request,CancellationToken cancellationToken)
        {
            var response = await _mediator.Send(request,cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Update(UpdateEdgeCommand request, CancellationToken cancellationToken)
        {
            var response = await _mediator.Send( request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Delete(DeleteEdgeCommand request,CancellationToken cancellationToken)
        {
            var response = await _mediator.Send( request, cancellationToken);
            return StatusCode(response.StatusCode, response);
        }
    }
}