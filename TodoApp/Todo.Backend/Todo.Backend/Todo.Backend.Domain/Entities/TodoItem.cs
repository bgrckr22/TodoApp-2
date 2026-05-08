using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Todo.Backend.Domain.Entities
{
    public class TodoItem : BaseEntity
    {
        public Guid NodeId { get; set; }
        public Node Node { get; set; } = default!;

        public string Text { get; set; } = default!;
        public bool IsCompleted { get; set; }

        public int OrderIndex { get; set; }
    }
}
