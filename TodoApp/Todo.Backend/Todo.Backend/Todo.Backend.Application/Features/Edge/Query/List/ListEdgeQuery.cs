using AutoMapper;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Edge.Query.List
{
    public sealed record ListEdgeQuery(Guid BoardId)
        : IRequest<Result<List<EdgeDto>>>;

    public sealed class ListEdgeQueryHandler(
       IEdgeRepository edgeRepository,
       IMapper mapper)
       : IRequestHandler<ListEdgeQuery, Result<List<EdgeDto>>>
    {
        public async Task<Result<List<EdgeDto>>> Handle(
            ListEdgeQuery request,
            CancellationToken cancellationToken)
        {
            var edges = await edgeRepository
                .GetAll()
                .Where(e => e.BoardId == request.BoardId && e.IsActive)
                .OrderBy(e => e.CreatedDate)
                .ToListAsync(cancellationToken);

            var dtoList = mapper.Map<List<EdgeDto>>(edges);
            return Result<List<EdgeDto>>.Succeed(dtoList);
        }
    }
}
