using GenericRepository;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Edge.Command.Update
{
    public sealed record UpdateEdgeCommand(
         Guid Id,
         Guid? SourceNodeId,
         Guid? TargetNodeId,
         string? SourceAnchor,
         string? TargetAnchor,
         double? SourceX,
         double? SourceY,
         double? TargetX,
         double? TargetY,
         string? Color,
         string? Label,
         bool? ArrowStart,
         bool? ArrowEnd,
         int? Style,
         double? Thickness,
         bool UpdateEndpoints = false
     ) : IRequest<Result<string>>;

    public sealed class UpdateEdgeCommandHandler(
       IEdgeRepository edgeRepository,
       IProjectAccessService projectAccess,
       IUserContext userContext,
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

            var access = await projectAccess.GetAccessForBoardAsync(edge.BoardId, userContext.UserId, cancellationToken);
            if (access < ProjectAccessLevel.Editor)
                return Result<string>.Failure("You do not have permission to modify this edge.");

            // Endpoint data: only update when explicitly flagged
            // (null can mean "not sent" or "intentionally floating" — flag disambiguates)
            if (request.UpdateEndpoints)
            {
                edge.SourceNodeId = request.SourceNodeId;
                edge.TargetNodeId = request.TargetNodeId;
                edge.SourceX = request.SourceX;
                edge.SourceY = request.SourceY;
                edge.TargetX = request.TargetX;
                edge.TargetY = request.TargetY;
            }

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