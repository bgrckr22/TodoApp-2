using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Edge.Command.Update
{
    public sealed record UpdateEdgeCommand(
         Guid Id,
         string? Color,
         string? Label,
         bool? ArrowStart,
         bool? ArrowEnd,
         int? Style,
         double? Thickness
     ) : IRequest<Result<string>>;

    public sealed class UpdateEdgeCommandHandler(
       IEdgeRepository edgeRepository,
       IUnitOfWork unitOfWork
   ) : IRequestHandler<UpdateEdgeCommand, Result<string>>
    {
        public async Task<Result<string>> Handle(
            UpdateEdgeCommand request,
            CancellationToken cancellationToken)
        {
            var edge = await edgeRepository
                .WhereWithTracking(x => x.Id == request.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (edge is null)
                return Result<string>.Failure("Edge not found");

            if (request.Color != null)
                edge.Color = request.Color;

            if (request.Label != null)
                edge.Label = request.Label;

            if (request.ArrowStart.HasValue)
                edge.ArrowStart = request.ArrowStart.Value;

            if (request.ArrowEnd.HasValue)
                edge.ArrowEnd = request.ArrowEnd.Value;

            if (request.Style.HasValue)
                edge.Style = (EdgeStyle)request.Style.Value;

            if (request.Thickness.HasValue)
                edge.Thickness = request.Thickness.Value;

            await unitOfWork.SaveChangesAsync(cancellationToken);

            return Result<string>.Succeed(edge.Id.ToString());
        }
    }
}