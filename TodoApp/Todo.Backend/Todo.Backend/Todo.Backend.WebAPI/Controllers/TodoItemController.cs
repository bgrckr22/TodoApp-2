using MediatR;
using Microsoft.AspNetCore.Mvc;
using Todo.Backend.Application.Features.Node.Command.Create;
using Todo.Backend.Application.Features.Node.Command.Delete;
using Todo.Backend.Application.Features.Node.Command.Move;
using Todo.Backend.Application.Features.Node.Command.Update;
using Todo.Backend.Application.Features.Node.Query.List;
using Todo.Backend.Application.Features.TodoItem.Command.Create;
using Todo.Backend.Application.Features.TodoItem.Command.Delete;
using Todo.Backend.Application.Features.TodoItem.Command.Update;
using Todo.Backend.Application.Features.TodoItem.Query.GetList;
using Todo.Backend.WebAPI.Abstractions;

namespace Todo.Backend.WebAPI.Controllers
{
    public class TodoItemController : ApiController
    {
        public TodoItemController(IMediator mediator) : base(mediator)
        {
        }

        [HttpGet]
        public async Task<IActionResult> GetByNode(Guid nodeId, CancellationToken ct)
        {
            var response = await _mediator.Send(new ListTodoItemsByNodeQuery(nodeId), ct);
            return StatusCode(response.StatusCode, response);
        }

        [HttpGet]
        public async Task<IActionResult> GetByBoard(Guid boardId, CancellationToken ct)
        {
            var response = await _mediator.Send(new ListTodoItemsByBoardQuery(boardId), ct);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Create(CreateTodoItemCommand request, CancellationToken ct)
        {
            var response = await _mediator.Send(request, ct);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Update(UpdateTodoItemCommand request, CancellationToken ct)
        {
            var response = await _mediator.Send(request, ct);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Delete(DeleteTodoItemCommand request, CancellationToken ct)
        {
            var response = await _mediator.Send(request, ct);
            return StatusCode(response.StatusCode, response);
        }

        [HttpPost]
        public async Task<IActionResult> Reorder(ReorderTodoItemsCommand request, CancellationToken ct)
        {
            var response = await _mediator.Send(request, ct);
            return StatusCode(response.StatusCode, response);
        }
    }
}