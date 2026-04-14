using AutoMapper;
using MediatR;
using Microsoft.EntityFrameworkCore;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Node.Query.List
{
    public sealed record ListNodeQuery(Guid BoardId)
       : IRequest<Result<List<NodeDto>>>;
    public sealed class ListNodeQueryHandler(
      INodeRepository nodeRepository,
      IMapper mapper)
      : IRequestHandler<ListNodeQuery, Result<List<NodeDto>>>
    {
        public async Task<Result<List<NodeDto>>> Handle(
            ListNodeQuery request,
            CancellationToken cancellationToken)
        {
            var nodes = await nodeRepository
                .GetAll()
                .Where(n => n.BoardId == request.BoardId && n.IsActive)
                .OrderBy(n => n.ZIndex)
                .ThenBy(n => n.OrderIndex)
                .ToListAsync(cancellationToken);

            var dtoList = mapper.Map<List<NodeDto>>(nodes);
            return Result<List<NodeDto>>.Succeed(dtoList);
        }
    }
}
